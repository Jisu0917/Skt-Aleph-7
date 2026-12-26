-- Supabase SQL Editor · 2/2. 첫 실행일(서울)부터 7일. 실제 학습/완료 이력은 생성하지 않는다.
begin;
do $seed$
declare
 day1 date := (now() at time zone 'Asia/Seoul')::date;
 week_id uuid := '60000000-0000-4000-8000-000000000001';
begin
 insert into study6.plans(id,title,starts,ends,priority,goal,minutes)
 values(week_id,'정보보안기사 필기 · 첫걸음',day1,day1+6,3,'5개 영역의 핵심 개념을 정리하고, 연습문제 20개를 푼 뒤 오답을 복습하기',300)
 on conflict(id) do nothing;
 if found then
   insert into study6.tasks(plan_id,title,due,priority,tag,minutes) values
    (week_id,'운영체제의 계정과 파일 권한 정리',day1,3,'시스템 보안',40),
    (week_id,'TCP/IP 계층별 역할을 한 장에 그리기',day1+1,3,'네트워크 보안',45),
    (week_id,'웹 세션과 쿠키의 차이 설명하기',day1+2,2,'애플리케이션 보안',40),
    (week_id,'기밀성·무결성·가용성 사례 정리',day1+3,2,'정보보안 일반',35),
    (week_id,'정보보호 관리 절차와 법규 용어 정리',day1+4,2,'관리 및 법규',40),
    (week_id,'영역별 연습문제 4개씩 풀고 채점하기',day1+5,3,'문제 풀이',60),
    (week_id,'틀린 문제 다시 풀고 다음 주 보완점 정하기',day1+6,2,'주간 복습',40);
 end if;
end
$seed$;
commit;
