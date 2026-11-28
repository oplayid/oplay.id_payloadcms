import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      // Konten blok berasal dari editor; karakter kutip & komentar teks di JSX
      // sudah lazim di repo ini sehingga diturunkan menjadi peringatan.
      'react/no-unescaped-entities': 'warn',
      'react/jsx-no-comment-textnodes': 'warn',
      // Pola hook berisiko harus nol: jangan diturunkan menjadi warning.
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/immutability': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^(_|ignore)',
        },
      ],
    },
  },
  ...[
    {
      id: 'legal',
      dirs: ['@/collections/ecommerce/*', '@/collections/webBuilder/*', '../ecommerce/*', '../webBuilder/*'],
    },
    {
      id: 'ecommerce',
      dirs: ['@/collections/legal/*', '@/collections/webBuilder/*', '../legal/*', '../webBuilder/*'],
    },
    {
      id: 'webbuilder',
      dirs: ['@/collections/legal/*', '@/collections/ecommerce/*', '../legal/*', '../ecommerce/*'],
    },
  ].map(({ id, dirs }) => ({
    files: [`src/collections/${id === 'webbuilder' ? 'webBuilder' : id}/**/*.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: dirs,
              message: `Core ${id} tidak boleh mengimpor koleksi layanan lain. Gunakan @/platform/bridges atau @/collections/shared.`,
            },
          ],
        },
      ],
    },
  })),
  {
    ignores: [
      '.next/',
      'src/payload-types.ts',
      'src/payload-generated-schema.ts',
      'src/app/(payload)/admin/importMap.js',
    ],
  },
]

export default eslintConfig
