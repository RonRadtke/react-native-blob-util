// Prints the report once the app has posted it, or fails.
const fs = require('fs');
const [file, seconds] = process.argv.slice(2);
const end = Date.now() + Number(seconds) * 1000;
const timer = setInterval(() => {
    if (fs.existsSync(file)) { clearInterval(timer); console.log('PROBE-RESULT\n' + fs.readFileSync(file, 'utf8')); }
    else if (Date.now() > end) { console.error('PROBE-RESULT none: the app sent no report'); process.exit(1); }
}, 1000);
