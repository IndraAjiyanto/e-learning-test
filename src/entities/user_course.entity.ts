import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Course } from './course.entity';
import { Exclude } from 'class-transformer';

@Entity('user_courses')
export class UserCourse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'progress', default: false })
  progress: boolean;

  @CreateDateColumn({ name: 'enrolledAt', type: 'timestamp' })
  enrolledAt: Date;

  @ManyToOne(() => User, (user) => user.userCourses, { onDelete: 'CASCADE' })
  @Exclude()
  user: User;

  @ManyToOne(() => Course, (course) => course.userCourses, {
    onDelete: 'CASCADE',
  })
  @Exclude()
  course: Course;
}
