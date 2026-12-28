// DashCAD (éditeur de plans) embarqué dans l'application, pour le hors ligne : copie de
// node_modules/@dash4/shared/dist/dashcad dans public/dashcad avant chaque construction (dossier non versionné).
import { cpSync, existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', '@dash4', 'shared', 'dist', 'dashcad')
const target = join(root, 'public', 'dashcad')
if (!existsSync(join(source, 'index.html'))) throw new Error('DashCAD absent de @dash4/shared (dist/dashcad) : mettre à jour le paquet')
rmSync(target, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
console.log('DashCAD copié dans public/dashcad')
