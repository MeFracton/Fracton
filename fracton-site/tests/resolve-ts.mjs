// Lets tests import app modules that use extensionless imports, as Vite allows.
import { register } from 'node:module';

register('./resolve-ts-hooks.mjs', import.meta.url);
