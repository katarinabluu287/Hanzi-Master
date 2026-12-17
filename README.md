# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
## Nguồn dữ liệu từ điển

Ứng dụng sử dụng dữ liệu từ điển Trung–Việt **CVDICT**:
- Nguồn: [ph0ngp/CVDICT](https://github.com/ph0ngp/CVDICT)
- Giấy phép: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Ghi chú: Dữ liệu được giữ nguyên nội dung gốc (`public/data/cvdict.txt`) và phân tích cục bộ trên trình duyệt (IndexedDB) để tra cứu offline.
