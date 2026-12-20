// Some IDEs export this variable, which starts Electron in Node.js mode.
delete process.env.ELECTRON_RUN_AS_NODE;
require('electron/cli');
