import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { gardenServer } from './server';

const folder = process.argv[2];
if (!folder) throw Error('Pass the folder containing your saved .fstg.json files.');
await gardenServer(folder).connect(new StdioServerTransport());
