import React from 'react';
import { CareerBranchModal, CareerDailyTargetModal } from './CareerModals';
import { ComicModal } from './ComicModal';
import { LocationWeatherModal } from './LocationWeatherModal';
import { PartnerVisionModal } from './PartnerVisionModal';
import { PmoRelapseModal, PmoResetModal, PmoSosModal } from './PmoModals';
import { ScheduleBlockModal } from './ScheduleBlockModal';

export const ModalsRoot: React.FC = () => (
  <>
    <LocationWeatherModal />
    <PartnerVisionModal />
    <ComicModal />
    <CareerBranchModal />
    <CareerDailyTargetModal />
    <ScheduleBlockModal />
    <PmoRelapseModal />
    <PmoSosModal />
    <PmoResetModal />
  </>
);
