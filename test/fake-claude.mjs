#!/usr/bin/env node
// Imita `claude auth` para probar el ingreso sin usar una cuenta real.
const fs = await import('node:fs');
const state = process.env.FAKE_CLAUDE_STATE, [, cmd] = process.argv.slice(2);
if (cmd === 'status') {
  const loggedIn = fs.existsSync(state);
  console.log(JSON.stringify(loggedIn ? { loggedIn, authMethod: 'claude.ai', email: 'ana@example.com', orgName: 'Cafetería Ana', subscriptionType: 'max' } : { loggedIn, authMethod: 'none' }));
} else if (cmd === 'logout') fs.rmSync(state, { force: true });
else if (cmd === 'login') {
  console.log("Opening browser to sign in…\nIf the browser didn't open, visit:\nhttps://claude.ai/oauth/authorize?ejemplo=1");
  process.stdout.write('Paste code here if prompted > ');
  process.stdin.on('data', (d) => {
    if (!String(d).includes('#')) { console.log("That doesn't look like the full code. Copy all of it, including the # in the middle."); return; }
    fs.writeFileSync(state, '');
    console.log('Login successful.');
    process.exit(0);
  });
} else { console.log('Claude Code de prueba\n\n> '); process.stdin.resume(); }
