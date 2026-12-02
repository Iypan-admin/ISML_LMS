import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { LiveClassesModule } from './live-classes/live-classes.module';
import { PortalsDataModule } from './portals/portals.module';
import { SpeakingModule } from './speaking/speaking.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    LiveClassesModule,
    PortalsDataModule,
    SpeakingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
