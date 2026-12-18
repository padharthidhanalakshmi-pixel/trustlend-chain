"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
let loading: Promise<any> | null = null;
function loadThree(): Promise<any> {
  const w = window as any;
  if (w.THREE) return Promise.resolve(w.THREE);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = THREE_URL;
    s.async = true;
    s.onload = () => resolve(w.THREE);
    s.onerror = reject;
    document.head.appendChild(s);
  });
  return loading;
}

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

/** Point clouds the sculpture morphs between: person, fingerprint, AI knot, ✓, block chain, document, ₹. */
function buildShapes(N: number) {
  const fill = (fn: (i: number) => number[]) => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const p = fn(i);
      a[i * 3] = p[0];
      a[i * 3 + 1] = p[1];
      a[i * 3 + 2] = p[2];
    }
    return a;
  };
  const sphere = fill(i => {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const th = i * 2.39996;
    const R = 3.1 + rnd(0.06);
    return [Math.cos(th) * r * R, y * R, Math.sin(th) * r * R];
  });
  const finger = fill(() => {
    const k = Math.floor(Math.random() * 16);
    const r = 0.35 + k * 0.2;
    const a = Math.random() * Math.PI * 2;
    if (Math.sin(a * 3 + k) > 0.85) return [rnd(0.02) + Math.cos(a) * r * 0.82, Math.sin(a) * r * 1.12, rnd(0.08)];
    return [
      Math.cos(a) * r * 0.82 + rnd(0.02),
      Math.sin(a) * r * 1.12 + rnd(0.02) + Math.sin(a * 2 + k) * 0.05,
      rnd(0.12),
    ];
  });
  const knot = fill(() => {
    const t = Math.random() * Math.PI * 2;
    const r = Math.cos(3 * t) + 2.2;
    return [
      r * Math.cos(2 * t) * 0.95 + rnd(0.13),
      r * Math.sin(2 * t) * 0.95 + rnd(0.13),
      -Math.sin(3 * t) * 0.95 + rnd(0.13),
    ];
  });
  const text = (str: string, size: number) => {
    const c = document.createElement("canvas");
    const W = 400;
    c.width = c.height = W;
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.font = `${size}px serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(str, W / 2, W / 2);
    const d = x.getImageData(0, 0, W, W).data;
    const pts: number[][] = [];
    for (let y = 0; y < W; y += 2)
      for (let xx = 0; xx < W; xx += 2)
        if (d[(y * W + xx) * 4 + 3] > 128) pts.push([(xx - W / 2) / 48, -(y - W / 2) / 48]);
    return fill(() => {
      const p = pts[Math.floor(Math.random() * pts.length)] ?? [0, 0];
      return [p[0] + rnd(0.03), p[1] + rnd(0.03), rnd(0.35)];
    });
  };
  const chain = fill(i => {
    const b = i % 5;
    const cx = (b - 2) * 1.9;
    const cy = Math.sin(b) * 0.4;
    const s = 0.62;
    const u = rnd(s);
    const v = rnd(s);
    const p = [
      [s, u, v],
      [-s, u, v],
      [u, s, v],
      [u, -s, v],
      [u, v, s],
      [u, v, -s],
    ][Math.floor(Math.random() * 6)];
    if (i % 9 === 0) return [cx + 0.95 + rnd(0.3), cy + rnd(0.02), rnd(0.02)];
    return [p[0] + cx, p[1] + cy, p[2]];
  });
  const doc = fill(i => {
    const w = 2.2;
    const h = 3;
    if (i % 3 === 0) {
      const e = Math.floor(Math.random() * 4);
      const t = rnd(1);
      return e < 2 ? [t * w, (e ? 1 : -1) * h, 0] : [(e === 2 ? 1 : -1) * w, t * h, 0];
    }
    const line = Math.floor(Math.random() * 12);
    return [-w + 0.4 + Math.random() * (line % 4 === 3 ? 2.2 : 3.6), h - 0.6 - line * 0.42 + rnd(0.03), rnd(0.04)];
  });
  return [sphere, finger, knot, text("✓", 300), chain, doc, text("₹", 320)];
}

/** Shape index per app page: 0 sphere · 1 fingerprint · 2 AI knot · 3 ✓ · 4 chain · 5 document · 6 ₹ */
function shapeFor(path: string) {
  const rules: [RegExp, number][] = [
    [/^\/(identity|onboarding|admin\/kyc)/, 1],
    [/^\/(model|credit)/, 2],
    [/^\/(loans|policy|admin\/policy|admin\/products)/, 3],
    [/^\/(audit|transactions|admin\/activity)/, 4],
    [/^\/documents/, 5],
    [/^\/(borrow|calculator|pay)/, 6],
  ];
  return rules.find(([re]) => re.test(path))?.[1] ?? 0;
}

/**
 * Warm particle sculpture behind the page.
 * `story`: morphs through the shapes as sections marked `data-ch` scroll past (landing page).
 * default: a slowly turning sphere of light (app and sign-in screens) — lighter on the GPU.
 * Loads three.js after the page is interactive and pauses while the tab is hidden.
 */
export default function Scene3D({ story = false, calm = false }: { story?: boolean; calm?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  // in the app the sculpture turns into the symbol of the page you are on, and morphs as you navigate
  const target = useRef(0);
  const glow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    target.current = story ? 0 : shapeFor(pathname ?? "/");
  }, [story, pathname]);

  useEffect(() => {
    let stop = false;
    let cleanup = () => {};
    const start = () =>
      loadThree()
        .then(THREE => {
          if (stop || !ref.current) return;
          const N = story ? 9000 : calm ? 6000 : 7000;
          const renderer = new THREE.WebGLRenderer({ canvas: ref.current, antialias: true, alpha: true });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, calm ? 1.5 : 2));
          const scene = new THREE.Scene();
          const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
          camera.position.z = 13;
          const resize = () => {
            renderer.setSize(window.innerWidth, window.innerHeight);
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
          };
          resize();
          window.addEventListener("resize", resize);

          const shapes = buildShapes(N);
          const geo = new THREE.BufferGeometry();
          const pos = new Float32Array(shapes[0]);
          const col = new Float32Array(N * 3);
          const c1 = new THREE.Color("#ffd39a");
          const c2 = new THREE.Color("#f2a65a");
          const c3 = new THREE.Color("#e07a6a");
          const tmp = new THREE.Color();
          for (let i = 0; i < N; i++) {
            const t = Math.random();
            tmp.copy(t < 0.5 ? c1 : c2).lerp(t < 0.5 ? c2 : c3, (t % 0.5) * 2);
            if (Math.random() < 0.06) tmp.set("#fff4e4");
            col.set([tmp.r, tmp.g, tmp.b], i * 3);
          }
          geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
          geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
          const spr = document.createElement("canvas");
          spr.width = spr.height = 64;
          const sx = spr.getContext("2d")!;
          const gr = sx.createRadialGradient(32, 32, 0, 32, 32, 32);
          gr.addColorStop(0, "rgba(255,255,255,1)");
          gr.addColorStop(0.35, "rgba(255,255,255,.5)");
          gr.addColorStop(1, "rgba(255,255,255,0)");
          sx.fillStyle = gr;
          sx.fillRect(0, 0, 64, 64);
          const mat = new THREE.PointsMaterial({
            size: story ? 0.085 : 0.09,
            map: new THREE.CanvasTexture(spr),
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          const holder = new THREE.Group();
          holder.add(new THREE.Points(geo, mat));
          scene.add(holder);
          const jitter = new Float32Array(N).map(() => Math.random() * 6.28);

          let prog = 0;
          let mx = 0;
          let my = 0;
          const onScroll = () => {
            if (!story) return;
            const secs = [...document.querySelectorAll("[data-ch]")];
            const mid = window.innerHeight / 2;
            let p = 0;
            secs.forEach((s, i) => {
              const r = s.getBoundingClientRect();
              if (r.top < mid) p = i + Math.min(1, Math.max(0, (mid - r.top) / r.height)) - 0.5;
            });
            prog = Math.max(0, Math.min(shapes.length - 1, p));
            window.dispatchEvent(new CustomEvent("chapter", { detail: Math.round(prog) }));
          };
          const onMove = (e: MouseEvent) => {
            mx = e.clientX / window.innerWidth - 0.5;
            my = e.clientY / window.innerHeight - 0.5;
            if (glow.current) glow.current.style.transform = `translate(${e.clientX - 210}px,${e.clientY - 210}px)`;
          };
          window.addEventListener("scroll", onScroll, { passive: true });
          window.addEventListener("mousemove", onMove);
          onScroll();

          const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
          let cur = 0;
          // app pages: morph straight from the current shape to the page's symbol (no walk through the others)
          let fromIdx = target.current;
          let toIdx = target.current;
          let since = 0;
          const clock = new THREE.Clock();
          let raf = 0;
          const right = calm ? 5.5 : 4.3;
          const frame = () => {
            const t = clock.getElapsedTime();
            let A: Float32Array;
            let B: Float32Array;
            let k: number;
            if (story) {
              cur += (prog - cur) * 0.06;
              const a = Math.floor(cur);
              A = shapes[a];
              B = shapes[Math.min(a + 1, shapes.length - 1)];
              k = ease(Math.min(1, Math.max(0, (cur - a - 0.15) / 0.7)));
            } else {
              if (target.current !== toIdx) {
                fromIdx = toIdx;
                toIdx = target.current;
                since = t;
              }
              A = shapes[fromIdx];
              B = shapes[toIdx];
              k = ease(Math.min(1, (t - since) / 1.6));
              cur = k < 0.5 ? fromIdx : toIdx;
            }
            const burst = Math.sin(k * Math.PI) * 1.2;
            for (let i = 0; i < N; i++) {
              const j = i * 3;
              const w = Math.sin(t * 1.3 + jitter[i]) * 0.03;
              pos[j] = A[j] + (B[j] - A[j]) * k + Math.cos(jitter[i]) * burst + w;
              pos[j + 1] = A[j + 1] + (B[j + 1] - A[j + 1]) * k + Math.sin(jitter[i] * 1.7) * burst + w;
              pos[j + 2] = A[j + 2] + (B[j + 2] - A[j + 2]) * k + Math.sin(jitter[i]) * burst;
            }
            geo.attributes.position.needsUpdate = true;
            const wide = window.innerWidth > 900;
            holder.position.x += ((wide ? right : 0) - holder.position.x) * 0.05;
            holder.position.z = wide ? 0 : -5;
            const flat = [1, 3, 5, 6].includes(Math.round(cur));
            holder.rotation.y +=
              ((flat ? mx * 0.6 + Math.sin(t * 0.4) * 0.25 : t * 0.18 + mx * 0.6) - holder.rotation.y) * 0.05;
            holder.rotation.x += (my * 0.3 + (flat ? 0 : 0.25) - holder.rotation.x) * 0.05;
            renderer.render(scene, camera);
          };
          const loop = () => {
            if (document.visibilityState === "visible") frame();
            raf = requestAnimationFrame(loop);
          };
          if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) frame();
          else loop();

          cleanup = () => {
            cancelAnimationFrame(raf);
            window.removeEventListener("resize", resize);
            window.removeEventListener("scroll", onScroll);
            window.removeEventListener("mousemove", onMove);
            renderer.dispose();
          };
        })
        .catch(() => undefined); // offline: the warm gradient background still shows

    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    idle(start);
    return () => {
      stop = true;
      cleanup();
    };
  }, [story, calm]);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-20 bg-[radial-gradient(900px_600px_at_75%_45%,rgb(242_166_90/0.16),transparent_65%),radial-gradient(700px_500px_at_10%_100%,rgb(224_122_106/0.1),transparent_60%)]"
      />
      <canvas ref={ref} aria-hidden className={`pointer-events-none fixed inset-0 -z-10 ${calm ? "opacity-80" : ""}`} />
      <div
        ref={glow}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 -z-10 size-[420px] rounded-full bg-[radial-gradient(circle,rgb(255_211_154/0.1),transparent_60%)] transition-transform duration-75"
      />
    </>
  );
}
