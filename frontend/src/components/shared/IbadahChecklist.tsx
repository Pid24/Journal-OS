import React from 'react';
import { useApp } from '../../state/AppContext';
import { isDateFriday } from '../../utils/date';

interface IbadahChecklistProps {
  variant: 'dashboard' | 'drawer';
}

export const IbadahChecklist: React.FC<IbadahChecklistProps> = ({ variant }) => {
  const { currentDate, ibadahState, toggleIbadah, switchView } = useApp();
  const isFriday = isDateFriday(currentDate);
  const wajib = ibadahState.sholat_wajib;
  const sunnah = ibadahState.sholat_sunnah;

  const isDzuhurChecked = !!(wajib.dzuhur || (isFriday && sunnah.jumat));
  const slotLabel = isFriday ? 'Jumat' : 'Dzuhur';
  const slotTitle = isFriday ? 'Sholat Jumat' : 'Sholat Dzuhur';
  const bookTitle = isFriday ? 'Lihat Doa Hari Jumat' : 'Lihat Doa Dzuhur';

  const handleDzuhurClick = () => {
    if (isFriday) {
      toggleIbadah('sunnah', 'jumat');
    } else {
      toggleIbadah('wajib', 'dzuhur');
    }
  };

  const openDzuhurPrayer = (e: React.MouseEvent) => {
    e.stopPropagation();
    switchView('prayers', { sholatKey: isFriday ? 'jumat' : 'dzuhur' });
  };

  const renderWajibChip = (key: 'subuh' | 'ashar' | 'maghrib' | 'isya', label: string) => {
    const checked = !!wajib[key];
    return (
      <div
        key={key}
        className={`prayer-chip ${checked ? 'checked' : ''}`}
        onClick={() => toggleIbadah('wajib', key)}
      >
        <div className={`modern-checkbox ${checked ? 'checked' : ''}`} />
        <span className="prayer-name">{label}</span>
        <span
          className="chip-book-icon"
          onClick={(e) => {
            e.stopPropagation();
            switchView('prayers', { sholatKey: key });
          }}
          title={`Lihat Doa ${label}`}
        >
          📖
        </span>
      </div>
    );
  };

  const renderSunnahChip = (key: 'tahajud' | 'dhuha' | 'taubat' | 'hajat', label: string) => {
    const checked = !!sunnah[key];
    return (
      <div
        key={key}
        className={`prayer-chip ${checked ? 'checked' : ''}`}
        onClick={() => toggleIbadah('sunnah', key)}
      >
        <div className={`modern-checkbox ${checked ? 'checked' : ''}`} />
        <span className="prayer-name">{label}</span>
        <span
          className="chip-book-icon"
          onClick={(e) => {
            e.stopPropagation();
            switchView('prayers', { sholatKey: key });
          }}
          title={`Lihat Doa ${label}`}
        >
          📖
        </span>
      </div>
    );
  };

  const wajibList = (
    <>
      {renderWajibChip('subuh', 'Subuh')}
      <div
        className={`prayer-chip ${isDzuhurChecked ? 'checked' : ''} ${isFriday ? 'friday-special' : ''}`}
        onClick={handleDzuhurClick}
        title={slotTitle}
      >
        <div className={`modern-checkbox ${isDzuhurChecked ? 'checked' : ''}`} />
        <span className="prayer-name">{slotLabel}</span>
        <span className="chip-book-icon" onClick={openDzuhurPrayer} title={bookTitle}>
          📖
        </span>
      </div>
      {renderWajibChip('ashar', 'Ashar')}
      {renderWajibChip('maghrib', 'Maghrib')}
      {renderWajibChip('isya', 'Isya')}
    </>
  );

  const sunnahList = (
    <>
      {renderSunnahChip('tahajud', 'Tahajud')}
      {renderSunnahChip('dhuha', 'Dhuha')}
      {renderSunnahChip('taubat', 'Taubat')}
      {renderSunnahChip('hajat', 'Hajat')}
    </>
  );

  if (variant === 'dashboard') {
    return (
      <div className="dash-ibadah-columns">
        <div className="dash-ibadah-col">
          <div className="dash-ibadah-col-title">WAJIB</div>
          <div className="dash-prayer-col-list">{wajibList}</div>
        </div>
        <div className="dash-ibadah-col">
          <div className="dash-ibadah-col-title">SUNNAH</div>
          <div className="dash-prayer-col-list">{sunnahList}</div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="ibadah-subgroup">
        <div className="subgroup-title">SHOLAT WAJIB 5 WAKTU</div>
        <div className="prayer-grid">{wajibList}</div>
      </div>
      <div className="ibadah-subgroup">
        <div className="subgroup-title">SHOLAT SUNNAH</div>
        <div className="sunnah-list">{sunnahList}</div>
      </div>
    </>
  );
};
