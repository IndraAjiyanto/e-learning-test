import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Answer } from './answer.entity';
import { UserAnswer } from './user_answer.entity';
import { Quiz } from './quiz.entity';
import { Exclude } from 'class-transformer';

export type QuestionType = 'multiple_choice' | 'voice_note';
export type VoiceLanguage = 'id-ID' | 'en-US' | 'ja-JP';

@Entity('questions')
export class Question {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  questionText: string;

  @Column({ type: 'varchar', default: 'multiple_choice' })
  questionType: QuestionType;

  @Column({ type: 'text', nullable: true })
  expectedAnswerText?: string | null;

  @Column({ type: 'int', default: 75 })
  similarityThreshold: number;

  @Column({ type: 'varchar', default: 'id-ID' })
  voiceLanguage: VoiceLanguage;

  @Column({ type: 'varchar', nullable: true })
  image?: string | null;

  @Column({ type: 'varchar', nullable: true })
  audio?: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => Quiz, (quiz) => quiz.questions, { onDelete: 'CASCADE' })
  @Exclude()
  quiz: Quiz;

  @OneToMany(() => Answer, (answer) => answer.question, {
    cascade: true,
    onDelete: 'CASCADE',
  })
  @Exclude()
  answers: Answer[];

  @OneToMany(() => UserAnswer, (userAnswer) => userAnswer.question, {
    cascade: true,
    onDelete: 'CASCADE',
  })
  @Exclude()
  userAnswers: UserAnswer[];
}
