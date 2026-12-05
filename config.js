// Jugnu's connection to Supabase (sign-in and saving).
// Leave both empty and Jugnu runs without accounts, saving on this phone only.
// Both values come from Supabase → Project Settings → API. The anon key is safe to be public:
// the database only lets each signed-in person read and write their own row.
window.JUGNU_CONFIG = {
  supabaseUrl: "https://zcpprulqjggurwtavvib.supabase.co",
  supabaseAnonKey: "sb_publishable_rL8b96OQmuzkTx68F7jrMg_MtuEX5ZI",
};
