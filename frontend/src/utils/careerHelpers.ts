import type { CareerDailyTarget, CareerMuaraPath, CareerRoadmapData } from '../types/models';
import { getOffsetDate, getShortDayName } from './date';

export function getMuaraId(path: CareerMuaraPath): string {
  return path.id || (path.label && path.label.toLowerCase().includes('pns') ? 'muara_pns' : 'muara_swasta');
}

export function getCareerDailyTargets(data: CareerRoadmapData | null): CareerDailyTarget[] {
  return data && data.phase1 && Array.isArray(data.phase1.daily_targets) ? data.phase1.daily_targets : [];
}

export function getCareerDailyStats(data: CareerRoadmapData | null, dateStr: string) {
  const targets = getCareerDailyTargets(data);
  const validIds = new Set(targets.map((t) => t.id));
  const rawList = data && data.daily_logs && Array.isArray(data.daily_logs[dateStr]) ? data.daily_logs[dateStr] : [];
  const doneSet = new Set(rawList.filter((id) => validIds.has(id)));
  const doneCount = doneSet.size;
  const totalCount = targets.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  return { targets, doneSet, doneCount, totalCount, pct };
}

export function getCareerDailyStreakAndWeek(data: CareerRoadmapData | null, todayStr: string) {
  const targets = getCareerDailyTargets(data);
  const totalCount = targets.length;

  let streak = 0;
  if (totalCount > 0) {
    const todayStats = getCareerDailyStats(data, todayStr);
    const startOffset = todayStats.doneCount > 0 ? 0 : -1;
    for (let offset = startOffset; offset >= -365; offset -= 1) {
      const dateStr = offset === 0 ? todayStr : getOffsetDate(todayStr, offset);
      const st = getCareerDailyStats(data, dateStr);
      if (st.doneCount > 0) {
        streak += 1;
      } else {
        break;
      }
    }
  }

  const week = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dateStr = offset === 0 ? todayStr : getOffsetDate(todayStr, offset);
    const st = getCareerDailyStats(data, dateStr);
    let status: 'empty' | 'partial' | 'full' = 'empty';
    if (st.totalCount > 0 && st.doneCount >= st.totalCount) {
      status = 'full';
    } else if (st.doneCount > 0) {
      status = 'partial';
    }
    week.push({
      date: dateStr,
      dayShort: getShortDayName(dateStr),
      dayNum: new Date(`${dateStr}T12:00:00`).getDate(),
      doneCount: st.doneCount,
      totalCount: st.totalCount,
      status,
      isToday: offset === 0,
    });
  }

  return { streak, week };
}

export interface CareerEdge {
  from: string;
  to: string;
  isActive: boolean;
  isInspected: boolean;
  isPivot: boolean;
  isSecondary: boolean;
}

export function getCareerPathConnections(data: CareerRoadmapData, selectedNode: string) {
  const branches = data.branches || [];
  const p3Paths = (data.phase3 && data.phase3.paths) || [];
  const p3Ids = p3Paths.map((p) => getMuaraId(p));
  const activeBrId = data.active_branch || 'fase1';
  const activeBr = branches.find((b) => b.id === activeBrId);

  const activeTargetMuaras = new Set<string>();
  if (activeBr) {
    if (activeBr.target_muara === 'both') {
      p3Ids.forEach((id) => activeTargetMuaras.add(id));
    } else if (activeBr.target_muara) {
      activeTargetMuaras.add(activeBr.target_muara);
    }
  }

  const edges: CareerEdge[] = [];
  branches.forEach((br) => {
    const isAct = activeBrId === br.id;
    const isInsp = selectedNode === br.id || selectedNode === 'fase1';
    edges.push({
      from: 'fase1',
      to: br.id,
      isActive: isAct,
      isInspected: isInsp,
      isPivot: !!br.is_pivot,
      isSecondary: false,
    });

    const primaryTargets = br.target_muara === 'both' ? p3Ids : [br.target_muara || 'muara_swasta'];
    primaryTargets.forEach((tId) => {
      if (!p3Ids.includes(tId)) return;
      edges.push({
        from: br.id,
        to: tId,
        isActive: isAct,
        isInspected: selectedNode === br.id || selectedNode === tId,
        isPivot: !!br.is_pivot,
        isSecondary: false,
      });
    });

    if (br.secondary_muara && br.target_muara !== 'both' && p3Ids.includes(br.secondary_muara)) {
      edges.push({
        from: br.id,
        to: br.secondary_muara,
        isActive: false,
        isInspected: selectedNode === br.id || selectedNode === br.secondary_muara,
        isPivot: false,
        isSecondary: true,
      });
    }
  });

  p3Ids.forEach((mId) => {
    edges.push({
      from: mId,
      to: 'visi',
      isActive: activeTargetMuaras.has(mId),
      isInspected: selectedNode === mId || selectedNode === 'visi',
      isPivot: false,
      isSecondary: false,
    });
  });

  return { edges, activeTargetMuaras };
}
