import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeviationRuleClientOverride } from './deviation-rule-client-override.entity';
import { DeviationRule } from './deviation-rule.entity';
import { DeviationRulesService } from './deviation-rules.service';
import { DeviationRulesController } from './deviation-rules.controller';
import { DeviationTypeSettings } from './deviation-type-settings.entity';

@Module({
  imports: [TypeOrmModule.forFeature([DeviationRule, DeviationTypeSettings, DeviationRuleClientOverride])],
  controllers: [DeviationRulesController],
  providers: [DeviationRulesService],
  exports: [DeviationRulesService],
})
export class DeviationRulesModule {}
