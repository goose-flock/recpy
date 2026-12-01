const expo = require("eslint-config-expo/flat");
module.exports = [
  ...expo,
  { ignores: ["android/**", "docs/**", "dist/**", "dist-web/**"] },
  // The v2 data layer writes Array<{...}> for object element types on purpose; not a lint topic.
  { files: ["src/**/*.{ts,tsx}"], rules: { "@typescript-eslint/array-type": "off" } },
];
