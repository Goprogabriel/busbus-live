self.addEventListener('message', async (event: MessageEvent<string>) => {
  const challenge = event.data;
  if (!/^[0-9a-f]{64}$/.test(challenge)) return;
  const encoder = new TextEncoder();
  const initial = crypto.getRandomValues(new Uint32Array(1))[0];
  const batchSize = 32;
  for (let batch = 0; batch < 32000; batch++) {
    const matches = await Promise.all(Array.from({ length: batchSize }, async (_, offset) => {
      const nonce = (initial + batch * batchSize + offset) >>> 0;
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(challenge + ':' + nonce)));
      return hash[0] === 0 && hash[1] === 0 ? nonce : undefined;
    }));
    const proof = matches.find(nonce => nonce !== undefined);
    if (proof !== undefined) {
      self.postMessage(String(proof));
      return;
    }
  }
  self.postMessage('');
});
