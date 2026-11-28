-- 닉네임만으로 온라인 랭킹 자동 참여 (Supabase Anonymous Sign-ins) — 기존 표·기록은 그대로 (삭제·변경 없음)
-- 익명 사용자도 role = authenticated · auth.uid() 가 있음 → 기존 RLS(본인 행만 읽기/쓰기 · 공개 랭킹은 검증된 점수만) 그대로 적용
--   · 익명 ↔ 정식 계정 권한 차이 없음 (점수는 어느 쪽이든 서버 함수만 기록 · 저장은 본인 것만)
--   · 익명 → 이메일 연결 때 user_id(UID) 가 그대로라 점수 · 저장 · 닉네임이 모두 이어짐
-- 추가: 클라우드 저장 크기 제한 (가입 없는 참여가 늘어도 큰 데이터로 DB 를 채우지 못하게) — 게임 저장은 보통 수십 KB
alter table public.sky_saves drop constraint if exists sky_saves_bundle_size;
alter table public.sky_saves add constraint sky_saves_bundle_size check (pg_column_size(bundle) < 262144) not valid;
alter table public.sky_saves validate constraint sky_saves_bundle_size;
-- 점수 표 조회용: 사용자별 최근 세션 수(남용 방지 함수가 씀) — 이미 있는 인덱스 사용 (sky_play_sessions_user)
