import { deployScript, artifacts } from "../rocketh/deploy.js";

/**
 * Deploys LoanManager. The platform relayer (LOAN_OPERATOR in .env) becomes an operator so the
 * backend can submit lifecycle transactions; the deployer stays owner.
 * Local:   yarn deploy
 * Sepolia: yarn deploy --network sepolia
 */
export default deployScript(
  async env => {
    const { deployer } = env.namedAccounts;
    const operator = process.env.LOAN_OPERATOR ?? "0x0000000000000000000000000000000000000000";
    await env.deploy("LoanManager", {
      account: deployer,
      artifact: artifacts.LoanManager,
      args: [operator],
    });
  },
  { tags: ["LoanManager"] },
);
