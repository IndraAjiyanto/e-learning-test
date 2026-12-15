import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('database_backup_settings')
export class DatabaseBackupSettings {
  @PrimaryColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'boolean' })
  enabled: boolean;
}
