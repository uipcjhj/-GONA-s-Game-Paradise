-- 스토리 모드 스테이지별 온라인 랭킹: 플레이 세션 종류에 'stage' 추가 (허용 값만 넓힘 · 기존 행·기록 변경 없음)
--   story = ARCADE 완주 런 (보드 story:<난이도>) · stage = 스토리 스테이지 1개 (보드 stage:<스테이지>:<난이도>, 그 스테이지 점수만)
alter table public.sky_play_sessions drop constraint if exists sky_play_sessions_mode_check;
alter table public.sky_play_sessions add constraint sky_play_sessions_mode_check check (mode in ('story', 'stage', 'hunt', 'daily'));
