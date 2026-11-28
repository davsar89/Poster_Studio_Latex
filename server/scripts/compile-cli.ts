/** Compile a project from the command line: npx tsx server/scripts/compile-cli.ts <slug|--template id> [draft|final] */
import { createProject } from '../src/projects.js';
import { events, requestCompile, type CompileStatus } from '../src/compile/compile.js';

const args = process.argv.slice(2);
let slug = args[0];
if (slug === '--template') slug = await createProject('test-' + args[1], args[1]), args.splice(0, 1);
const mode = (args[1] as 'draft' | 'final') ?? 'draft';
console.log('compiling', slug, mode);
events.on('status', (_s: string, st: CompileStatus) => {
  if (st.step) console.log(' ', st.step);
  if (st.state === 'done' || st.state === 'failed') {
    console.log(st.state, `${((st.durationMs ?? 0) / 1000).toFixed(1)}s`);
    for (const d of st.diagnostics) console.log(` [${d.severity}] ${d.message} ${d.targetId ?? ''}\n    ${d.detail.split('\n')[0]}`);
    for (const c of st.columns) console.log(`  col ${c.column}: ${(c.naturalPt / 28.45).toFixed(1)}cm / ${(c.availablePt / 28.45).toFixed(1)}cm`);
    process.exit(st.state === 'done' ? 0 : 1);
  }
});
requestCompile(slug, mode, 'cli');
