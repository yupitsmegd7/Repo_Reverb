import ts from 'typescript-eslint'
export default ts.config(...ts.configs.recommended, {
  files: ['src/**/*.ts','src/**/*.tsx'],
  rules: {'@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^_',ignoreRestSiblings:true}]}
})
