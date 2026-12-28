import { handleRequest, type Env } from './handler.ts'

export default {
  fetch: (req: Request, env: Env) => handleRequest(req, env),
}
