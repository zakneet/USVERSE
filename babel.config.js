const fs = require('node:fs');
const path = require('node:path');

/**
 * `import { Heart } from 'lucide-react-native'` becomes an import of that one icon. Metro ships a
 * package whole as soon as one name of it is used: that was 750 KB of icons in the first download.
 */
function oneIconEach({ types: t }) {
  const index = fs.readFileSync(path.join(__dirname, 'node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs'), 'utf8');
  const file = new Map();
  for (const [, names, from] of index.matchAll(/export \{([^}]+)\} from '\.\/icons\/([\w-]+)\.mjs'/g)) for (const [, name] of names.matchAll(/default as (\w+)/g)) file.set(name, from);
  return {
    name: 'one-icon-each',
    visitor: {
      ImportDeclaration(p) {
        const { source, specifiers, importKind } = p.node;
        if (source.value !== 'lucide-react-native' || importKind === 'type') return;
        const icon = (s) => t.isImportSpecifier(s) && s.importKind !== 'type' && file.get(s.imported.name ?? s.imported.value);
        const rest = specifiers.filter((s) => !icon(s));
        if (rest.length === specifiers.length) return;
        p.replaceWithMultiple([
          ...specifiers.filter(icon).map((s) => t.importDeclaration([t.importDefaultSpecifier(s.local)], t.stringLiteral(`lucide-react-native/icons/${icon(s)}`))),
          ...(rest.length ? [t.importDeclaration(rest, source)] : []),
        ]);
      },
    },
  };
}

module.exports = (api) => {
  api.cache(true);
  return { presets: ['babel-preset-expo'], plugins: [oneIconEach] };
};
