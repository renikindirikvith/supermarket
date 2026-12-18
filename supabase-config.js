/* Add the Supabase Project URL and publishable key from your project API settings. */
window.FRESHMART_SUPABASE_CONFIG = {
  url: 'https://ahbpjqoqbxdisqjsnhym.supabase.co',
  publishableKey: 'sb_publishable_mGBmhQFj7cQbqHbcOxM_sw_uHTeRD-7'
};

window.createFreshMartSupabaseClient = function () {
  const config = window.FRESHMART_SUPABASE_CONFIG || {};
  if (!config.url || !config.publishableKey || !window.supabase?.createClient) return null;
  return window.supabase.createClient(config.url, config.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
};
window.freshmartSupabaseClient = window.createFreshMartSupabaseClient();
