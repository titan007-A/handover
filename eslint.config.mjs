import vitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

export default [
  ...vitals,
  ...typescript,
  { ignores: [".next/", "node_modules/", ".data/", "drizzle/", "uploads/"] },
];
