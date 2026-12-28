// A few dependencies expect these Node.js globals. This has to be imported
// before anything else.
import { Buffer } from 'buffer';
import process from 'process/browser';

Object.assign(globalThis, { Buffer, process });
