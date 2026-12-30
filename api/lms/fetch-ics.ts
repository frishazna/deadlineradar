import { handleLmsApiRequest, type ProxyReq, type ProxyRes } from '../../server/lmsProxy.ts';

export default async function handler(req: ProxyReq, res: ProxyRes) {
  req.url = '/api/lms/fetch-ics';
  await handleLmsApiRequest(req, res);
}
