// Encaminha seu-dominio.com/crm* para o CRM no servidor (Cloudflare Tunnel no hostname definido em ORIGEM).
// O caminho, o método, os cabeçalhos (cookie, Origin) e o corpo vão iguais; redirecionamentos voltam ao navegador.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    url.hostname = env.ORIGEM;
    return fetch(new Request(url, request), { redirect: 'manual' });
  },
};
