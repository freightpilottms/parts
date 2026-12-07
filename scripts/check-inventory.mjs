import { pool } from '../lib/storage.mjs';

try {
  if (!process.env.DATABASE_URL || process.env.PARTS_LOCAL_PREVIEW !== '0') {
    throw new Error('CONFIG');
  }
  const result = await pool.query('SELECT id FROM parts_app.items LIMIT 1');
  console.log(result.rowCount ? 'Supabase: postojeći artikal je pročitan.' : 'Supabase: tabela artikala je prazna.');
} catch (error) {
  console.error('Provjera pristupa artiklima nije uspjela (%s).', error.code ?? 'provjerite konfiguraciju');
  process.exitCode = 1;
} finally {
  await pool.end();
}
