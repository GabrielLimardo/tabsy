// Import de efecto: se importa primero en main.tsx para que la migración corra antes de que otro módulo lea el almacenamiento.
import { runStorageMigration } from './migrateStorage';

runStorageMigration();
