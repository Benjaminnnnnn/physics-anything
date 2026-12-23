// Four moments from AI apps. The request names the real thing, never our tools. Both sides get exactly the same words and the same page.
const css = `body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:32px;background:#f1f2f4;font:16px/1.4 system-ui;color:#17181a}
button{font:inherit;padding:10px 18px;border:0;border-radius:20px;background:#17181a;color:#fff}
.stage{position:relative;width:420px;height:260px;display:grid;place-items:center;overflow:hidden;background:#fff;border-radius:16px}
#target[hidden]{display:none}`;
export const page = (c) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Agent</title>
<style>
${css}
${c.css}
</style>
<div class="stage">${c.html}</div>
<button id="run">Run</button>
<script>
  // Shows the element. The motion is missing.
  document.querySelector('#run').addEventListener('click', () => {
    document.querySelector('#target').hidden = false;
  });
</script>
</html>
`;
const end = ' Edit index.html. Keep the ids, and start the motion when Run is clicked.';
export const CASES = [
  { id: 'ball', ask: `When the agent finishes, its "Research finished" notice (#target) should drop in and bounce to rest like a real rubber ball.${end}`,
    css: '#target{padding:16px 22px;border-radius:18px;background:#fff;box-shadow:0 0 0 1px #0001,0 10px 24px -12px #0004}', html: '<div id="target" hidden><b>Research finished</b><br>12 sources, 4 minutes</div>' },
  { id: 'coin', ask: `When a long task is done, its badge (#target) should rattle to rest like a coin spinning down on a table.${end}`,
    css: '#target{width:104px;height:104px;border-radius:32px;background:#17181a;color:#ffb547;display:grid;place-items:center;font-size:44px}', html: '<div id="target" hidden>✓</div>' },
  { id: 'door', ask: `The document panel (#target) should slide in from the right beside the chat and close like a soft-close cupboard door.${end}`,
    css: '#target{position:absolute;inset:0 0 0 auto;width:260px;box-sizing:border-box;padding:20px;background:#fff;box-shadow:-1px 0 #0002,-20px 0 40px -24px #0004}', html: '<div id="target" hidden><b>Launch plan</b><br>Version 1</div>' },
  { id: 'spring', ask: `The agent asked for something it may not do. The Allow button (#target) should refuse with a quick buzz, like a weight on a stiff steel spring.${end}`,
    css: '#target{padding:12px 32px;border-radius:24px;background:#17181a;color:#fff}', html: '<div id="target">Allow</div>' },
];
