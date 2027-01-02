import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "archive/**"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Prose pages are full of apostrophes and quotation marks; React renders
      // them correctly unescaped.
      "react/no-unescaped-entities": "off",
    },
  },
];

export default config;
