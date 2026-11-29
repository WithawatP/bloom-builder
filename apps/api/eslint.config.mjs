import globals from 'globals';
import tseslint from 'typescript-eslint';
import base from '../../eslint.config.base.mjs';

export default tseslint.config(
  ...base,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
    rules: {
      // Nest resolves constructor-injected classes at runtime via emitDecoratorMetadata,
      // so those imports must stay value imports.
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
  {
    // The Vercel function entry (CommonJS, loads the compiled app from dist/).
    files: ['api/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
