import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('public_backup_settings')
export class PublicBackupSettings {
  @PrimaryColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'boolean' })
  enabled: boolean;
}
