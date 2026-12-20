import tsParser from '@typescript-eslint/parser'

const iconPackRule = {
  'no-restricted-imports': [
    'error',
    {
      paths: [
        {
          name: '@heroicons/react',
          message: 'Use @phosphor-icons/react — it is the single icon pack.',
        },
        {
          name: 'lucide-react',
          message: 'Use @phosphor-icons/react — it is the single icon pack.',
        },
        {
          name: 'react-icons',
          message: 'Use @phosphor-icons/react — it is the single icon pack.',
        },
        {
          name: '@radix-ui/react-icons',
          message: 'Use @phosphor-icons/react — it is the single icon pack.',
        },
      ],
      patterns: [
        '@heroicons/*',
        'lucide-*',
        'react-icons/*',
        '@radix-ui/react-icons*',
      ],
    },
  ],
}

const noHexStylesSelector = {
  selector:
    "JSXAttribute[name.name='style'] Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
  message:
    'Do not use raw hex colors in inline styles — use an --obiter-* design token (via a Tailwind utility) instead.',
}

const noHexInStylesRule = {
  'no-restricted-syntax': ['error', noHexStylesSelector],
}

const editorChromeRoleSelector = {
  selector:
    "CallExpression[callee.property.name='getByRole'] > Literal.arguments:first-child[value=/^(menu|menuitem|menuitemcheckbox|menuitemradio|tablist|tabpanel)$/]",
  message:
    'Reach the document chrome through apps/web/e2e/editor-chrome.ts instead of querying its roles.',
}

export default [
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/out/**',
      '**/.output/**',
      '**/routeTree.gen.ts',
      'packages/litura-inference/**',
      'vendor/scribo/**',
    ],
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    languageOptions: { parser: tsParser },
    rules: { ...iconPackRule, ...noHexInStylesRule },
  },
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    rules: { ...iconPackRule, ...noHexInStylesRule },
  },
  {
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser },
    rules: {
      ...noHexInStylesRule,
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...iconPackRule['no-restricted-imports'][1].paths,
            {
              name: '@obiter/app-shell',
              message:
                'packages/ui is presentation-only and must not import @obiter/app-shell.',
            },
            {
              name: '@tanstack/react-query',
              message:
                'packages/ui is presentation-only and must not own network/query state.',
            },
            {
              name: '@tanstack/react-router',
              message:
                'packages/ui is presentation-only and must not depend on app routing.',
            },
          ],
          patterns: [
            ...iconPackRule['no-restricted-imports'][1].patterns,
            '@obiter/app-shell/*',
          ],
        },
      ],
    },
  },
  {
    files: ['packages/contracts/src/**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              message:
                'packages/contracts is pure schema/type definitions and must not import React.',
            },
            {
              name: 'react-dom',
              message:
                'packages/contracts is pure schema/type definitions and must not import React DOM.',
            },
            {
              name: '@obiter/ui',
              message: 'packages/contracts must not import UI packages.',
            },
            {
              name: '@obiter/app-shell',
              message: 'packages/contracts must not import @obiter/app-shell.',
            },
          ],
          patterns: ['@obiter/ui/*', '@obiter/app-shell/*'],
        },
      ],
    },
  },
  {
    files: ['apps/web/e2e/*.spec.ts'],
    ignores: ['apps/web/e2e/responsive-shell.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        noHexStylesSelector,
        editorChromeRoleSelector,
      ],
    },
  },
]
