import js from '@eslint/js';
import globals from 'globals';

export default [
 {ignores:['dist/**','node_modules/**','playwright-report/**','test-results/**']},
 js.configs.recommended,
 {files:['**/*.js','**/*.mjs','**/*.jsx'],languageOptions:{ecmaVersion:'latest',globals:{...globals.node,...globals.browser},
  parserOptions:{ecmaFeatures:{jsx:true}}},rules:{'no-unused-vars':'off','no-empty':['error',{allowEmptyCatch:true}]}},
];
