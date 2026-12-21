import { endpoint } from './engine.mjs'
Deno.serve((req: Request) => endpoint(req, (key: string) => Deno.env.get(key)))
