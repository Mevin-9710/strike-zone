// Mock of the CrazyGames HTML5 SDK v3 as it behaves during Basic Launch (ads off -> adError), guest user by default.
// Every call is logged to window.__sdk.calls; misuse (calls before init, unbalanced loading/gameplay) is logged to window.__sdk.warn.
(function () {
  const cfg = Object.assign({ user: null, accounts: true, instant: false, invite: {}, mute: false, adsOn: false, friends: [] }, window.__sdkCfg || {});
  const S = window.__sdk = { calls: [], warn: [], inited: false, loading: null, gameplay: false, data: {}, room: null, listeners: { settings: [], auth: [], join: [] } };
  const log = (n, a) => { S.calls.push([n, +(performance.now() / 1000).toFixed(2), a === undefined ? '' : JSON.stringify(a).slice(0, 120)]); if (!S.inited && n !== 'init') S.warn.push('before init: ' + n); };
  const game = {
    get settings() { return { muteAudio: cfg.mute, disableChat: false }; },
    addSettingsChangeListener(cb) { log('addSettingsChangeListener'); S.listeners.settings.push(cb); },
    removeSettingsChangeListener() { },
    loadingStart() { log('loadingStart'); if (S.loading === true) S.warn.push('loadingStart twice'); S.loading = true; },
    loadingStop() { log('loadingStop'); if (S.loading !== true) S.warn.push('loadingStop without start'); S.loading = false; },
    gameplayStart() { log('gameplayStart'); if (S.gameplay) S.warn.push('gameplayStart twice'); S.gameplay = true; },
    gameplayStop() { log('gameplayStop'); if (!S.gameplay) S.warn.push('gameplayStop without start'); S.gameplay = false; },
    happytime() { log('happytime'); },
    inviteLink(p) { log('inviteLink', p); return 'https://www.crazygames.com/game/blastline?' + new URLSearchParams(p).toString(); },
    showInviteButton(p) { log('showInviteButton', p); return game.inviteLink(p); },
    hideInviteButton() { log('hideInviteButton'); },
    getInviteParam(k) { log('getInviteParam', k); return cfg.invite[k] ?? null; },
    get isInstantMultiplayer() { return !!cfg.instant; },
    updateRoom(r) { log('updateRoom', r); S.room = r; },
    leftRoom() { log('leftRoom'); S.room = null; },
    addJoinRoomListener(cb) { log('addJoinRoomListener'); S.listeners.join.push(cb); },
    removeJoinRoomListener() { },
  };
  const ad = {
    requestAd(type, cb) {
      log('requestAd', type);
      setTimeout(() => {
        if (cfg.adsOn) { cb?.adStarted?.(); setTimeout(() => cb?.adFinished?.(), 300); }
        else cb?.adError?.({ code: 'unfilled', message: 'Ads are disabled during Basic Launch' });
      }, 120);
    },
    async hasAdblock() { log('hasAdblock'); return false; },
  };
  const user = {
    get isUserAccountAvailable() { return cfg.accounts; },
    async getUser() { log('getUser'); return cfg.user; },
    async showAuthPrompt() { log('showAuthPrompt'); if (!cfg.accounts) throw { code: 'userAccountsDisabled' }; cfg.user = { username: 'SweepUser', profilePictureUrl: '' }; S.listeners.auth.forEach(f => f(cfg.user)); return cfg.user; },
    addAuthListener(cb) { log('addAuthListener'); S.listeners.auth.push(cb); },
    removeAuthListener() { },
    async getUserToken() { log('getUserToken'); if (!cfg.user) throw { code: 'userNotAuthenticated' }; return 'tok'; },
    async listFriends(o) { log('listFriends', o); if (!cfg.user) throw { code: 'userNotAuthenticated' }; return { friends: cfg.friends, total: cfg.friends.length, page: 1, size: o?.size || 20, hasMore: false }; },
  };
  const data = {
    getItem(k) { return k in S.data ? S.data[k] : null; },
    setItem(k, v) { S.data[k] = String(v); },
    removeItem(k) { delete S.data[k]; },
    clear() { S.data = {}; },
  };
  window.CrazyGames = { SDK: {
    environment: 'crazygames', isQaTool: false,
    async init() { log('init'); await new Promise(r => setTimeout(r, 150)); S.inited = true; },
    game, ad, user, data,
  } };
})();
