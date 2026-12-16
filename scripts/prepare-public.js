import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { generateRecipe } from '../src/recipe.js';
import { serializeRecipe } from '../src/files.js';
await mkdir('public/examples', { recursive: true });
await copyFile('THIRD_PARTY_NOTICES.md', 'public/third-party-notices.txt');
const recipe = generateRecipe({ name: 'قهوة الصباح — مثال', dose_g: 16, water_ml: 256, note: 'مثال للتعديل والتجربة، وليس وصفة مختبرة على بنّك.' });
await writeFile('public/examples/morning.json', serializeRecipe(recipe));
await writeFile('public/examples/morning.yaml', serializeRecipe(recipe, 'yaml'));
