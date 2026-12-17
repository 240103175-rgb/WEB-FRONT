#!/usr/bin/env node
// Runs N copies of the built API on one port (node:cluster), the local stand-in for k8s replicas
// behind a Service. Used by the load-test tuning log to separate "one process is CPU-bound" from
// "the database is the limit".   WORKERS=4 PORT=4200 node infra/drills/cluster.mjs
import cluster from 'node:cluster';
import { availableParallelism } from 'node:os';


const n = Number(process.env.WORKERS ?? Math.max(1, availableParallelism() - 2));
if (cluster.isPrimary) {
  cluster.schedulingPolicy = cluster.SCHED_RR; // round-robin on every OS (Windows defaults to the OS)
  for (let i = 0; i < n; i++) cluster.fork();
  cluster.on('exit', (w, code) => {
    console.error(`worker ${w.process.pid} exited (${code}), restarting`);
    cluster.fork();
  });
  console.warn(JSON.stringify({ msg: 'cluster up', workers: n }));
} else {
  await import(new URL('../../apps/api/dist/server.js', import.meta.url).href);
}
