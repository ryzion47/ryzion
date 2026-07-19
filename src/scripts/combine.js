import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const migrationsDir = path.resolve(__dirname, "../../supabase/migrations");
const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

let combined = "";
for (const file of files) {
  const content = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  combined += `-- ==========================================\n`;
  combined += `-- MIGRATION: ${file}\n`;
  combined += `-- ==========================================\n\n`;
  combined += content;
  combined += `\n\n`;
}

const outputPath = path.resolve(__dirname, "../../supabase/all_migrations.sql");
fs.writeFileSync(outputPath, combined);
console.log(`Combined all ${files.length} migrations to: ${outputPath}`);
