-- 공부를 마친 뒤에만 사용하는 수동 입력 양식. 앱의 타이머를 썼다면 다시 입력하지 않는다.
-- 1. 아래 목록에서 공부한 할 일의 id를 확인한다.
select id,title,due from study6.tasks where deleted is null order by due,id;

-- 2. NULL 세 칸에 실제 정보 입력. 같은 기록을 다시 실행해도 중복되지 않도록 입력값에서 요청 ID를 만든다.
-- 시작과 종료는 'YYYY-MM-DD HH:MM' 형식의 서울 시각이다. 값이 비어 있으면 저장하지 않는다.
do $record$
declare
 task uuid := NULL;
 start_local timestamp := NULL;
 end_local timestamp := NULL;
 study_note text := '';
 obstacle text := '';
begin
 if task is null or start_local is null or end_local is null then
   raise notice '미입력 상태입니다. 실행 기록을 만들지 않았습니다.';
   return;
 end if;
 perform public.study6_diary('log',jsonb_build_object(
   'id',task,
   'request_id',md5(task::text || '|' || start_local::text || '|' || end_local::text)::uuid,
   'started',start_local at time zone 'Asia/Seoul',
   'ended',end_local at time zone 'Asia/Seoul',
   'note',study_note,'reason',obstacle
 ));
end
$record$;
