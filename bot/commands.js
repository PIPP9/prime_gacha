// 디스코드에 등록하는 명령 목록. 고치면 봇의 주소를 한 번 열어 다시 등록합니다.
import { perm } from './discord.js';
import { GRADES } from '../js/core/grades.js';

const STR = 3, INT = 4, BOOL = 5, USER = 6;
const opt = (type, name, description, more = {}) => ({ type, name, description, ...more });
const need = { required: true };
const cmd = (name, description, options = [], more = {}) => ({ type: 1, name, description, options, contexts: [0], integration_types: [0], ...more });
const sub = (name, description, options = []) => ({ type: 1, name, description, options });
const why = opt(STR, '이유', '기록에 남아요', { ...need, max_length: 200 });
const who = opt(USER, '사람', '누구에게 할까요?', need);

export const COMMANDS = [
  cmd('뽑기', '사이트와 같은 계정으로 소수를 뽑아요', [opt(INT, '횟수', '고르지 않으면 1회', { choices: [{ name: '1회 (100 광자)', value: 1 }, { name: '11연 (1,000 광자)', value: 11 }] })]),
  cmd('출석', '오늘의 광자를 받아요'),
  cmd('기록', '모은 소수와 광자를 봐요', [opt(USER, '사람', '고르지 않으면 내 기록')]),
  cmd('도감', '내가 모은 소수를 희소성 순서로 봐요', [opt(INT, '등급', '한 등급만 보기', { choices: GRADES.map((g, i) => ({ name: g.name, value: i })) })]),
  cmd('소수', '수 하나를 살펴봐요', [opt(STR, '수', '예: 1031', { ...need, max_length: 250 })]),
  cmd('업적', '업적을 보고 보상을 받아요'),
  cmd('대표', '대표 소수를 세워요', [opt(STR, '수', '만난 소수', { ...need, max_length: 250 })]),
  cmd('설정', '소식 공개와 공지 알림을 정해요'),
  cmd('운영', '운영자만 쓸 수 있어요', [
    sub('현황', '사이트와 봇의 상태를 봐요'),
    sub('유저', '한 사람의 기록을 자세히 봐요', [who]),
    sub('장부', '한 사람의 광자가 언제 왜 바뀌었는지 봐요', [who]),
    sub('점검', '기록의 앞뒤가 맞지 않는 계정을 찾아요'),
    sub('광자', '한 사람에게 광자를 주거나 거둬요', [who, opt(INT, '양', '거둘 때는 빼기 부호를 붙여요', { ...need, min_value: -1000000, max_value: 1000000 }), why]),
    sub('선물', '모두에게 광자를 줘요', [opt(INT, '양', '한 사람이 받을 광자', { ...need, min_value: 1, max_value: 100000 }), why]),
    sub('제한', '한 사람의 뽑기와 보상을 막아요', [who, why]),
    sub('제한해제', '막았던 것을 풀어요', [who, why]),
    sub('공지', '공지를 써요', [opt(BOOL, '사이트', '사이트에도 보여 줄까요? (기본: 예)'), opt(INT, '기간', '사이트에 보여 줄 날수 (기본: 7)', { min_value: 1, max_value: 365 }), opt(BOOL, '알림', '공지 알림을 켠 사람을 부를까요? (기본: 아니요)')]),
    sub('공지내리기', '사이트에 걸린 공지를 내려요'),
    sub('기록', '운영자가 한 일을 봐요'),
  ], { default_member_permissions: String(perm('moderate')) }),
  cmd('설치', '채널과 역할을 만들어요. 봇의 주인만 쓸 수 있어요', [opt(BOOL, '옮기기', '다른 서버에 이어져 있던 봇을 이 서버로 옮겨요'), opt(BOOL, '바로가기', '사이트에 이 서버로 오는 단추를 보여 줄까요? (기본: 예)')], { default_member_permissions: String(perm('admin')) }),
];
