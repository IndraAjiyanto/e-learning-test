import {
  Column,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  JoinColumn,
} from 'typeorm';
import { Question } from './question.entity';
import { User } from './user.entity';
import { Answer } from './answer.entity';
import { Exclude } from 'class-transformer';

@Entity('user_answers')
export class UserAnswer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', nullable: true })
  voiceAudioUrl?: string | null;

  @Column({ type: 'text', nullable: true })
  transcriptText?: string | null;

  @Column({ type: 'int', nullable: true })
  similarityScore?: number | null;

  @Column({ type: 'boolean', nullable: true })
  isCorrect?: boolean | null;

  @Column({ type: 'int', default: 0 })
  voiceAttemptCount: number;

  @ManyToOne(() => Question, (question) => question.userAnswers, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'questionId' })
  @Exclude()
  question: Question;

  @ManyToOne(() => Answer, (answer) => answer.userAnswers, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'answerId' })
  @Exclude()
  answer: Answer | null;

  @ManyToOne(() => User, (user) => user.userAnswers, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  @Exclude()
  user: User;
}
