/**
 * expo-blur ships a tsconfig that extends `expo-module-scripts/tsconfig.base`,
 * which is not installed for app consumers. Opening package source in the IDE
 * then fails with "--jsx is not set". Rewrite a self-contained tsconfig after install.
 */
const fs = require("node:fs");
const path = require("node:path");

const target = path.join(
  __dirname,
  "..",
  "node_modules",
  "expo-blur",
  "tsconfig.json",
);

const contents = `{
  "compilerOptions": {
    "jsx": "react-jsx",
    "strict": true,
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ESNext", "DOM"],
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "rootDir": "./src",
    "outDir": "./build"
  },
  "include": ["./src"],
  "exclude": [
    "**/__mocks__/*",
    "**/__tests__/*",
    "**/__rsc_tests__/*",
    "**/*.web.tsx"
  ]
}
`;

if (!fs.existsSync(path.dirname(target))) {
  process.exit(0);
}

fs.writeFileSync(target, contents);
console.log("fixed expo-blur/tsconfig.json (jsx)");
