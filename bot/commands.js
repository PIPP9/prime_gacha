// 디스코드에 등록하는 명령 목록. 고치면 봇의 주소를 한 번 열어 다시 등록합니다.
import { perm } from './discord.js';
import { GRADES } from '../js/core/grades.js';
import { KINDS } from './ask.js';
import { SIZES } from './match.js';

const STR = 3, INT = 4, BOOL = 5, USER = 6;
const opt = (type, name, description, more = {}) => ({ type, name, description, ...more });
const need = { required: true };
const cmd = (name, description, options = [], more = {}) => ({ type: 1, name, description, options, contexts: [0], integration_types: [0], ...more });
const sub = (name, description, options = []) => ({ type: 1, name, description, options });
const why = opt(STR, '이유', '운영 기록에 남아요', { ...need, max_length: 200 });
const who = opt(USER, '유저', '대상 유저', need);

export const COMMANDS = [
  cmd('뽑기', '사이트와 같은 계정으로 소수를 뽑아요', [opt(INT, '횟수', '비워 두면 1회', { choices: [{ name: '1회 (광자 100개)', value: 1 }, { name: '11연 (광자 1,000개)', value: 11 }] })]),
  cmd('출석', '오늘의 출석 보상을 받아요'),
  cmd('기록', '내 기록이나 다른 유저의 기록을 봐요', [opt(USER, '유저', '비워 두면 내 기록')]),
  cmd('도감', '내가 보유한 소수를 희소한 순으로 봐요', [opt(INT, '등급', '비워 두면 모든 등급', { choices: GRADES.map((g, i) => ({ name: g.name, value: i })) })]),
  cmd('소수', '소수의 등급과 특징을 찾아봐요', [opt(STR, '수', '예: 1031', { ...need, max_length: 250 })]),
  cmd('업적', '업적을 확인하고 보상을 받아요'),
  cmd('대표', '대표 소수를 설정해요', [opt(STR, '수', '보유한 소수 중 하나', { ...need, max_length: 250 })]),
  cmd('대전모집', '온라인 대전을 함께할 상대를 찾아요', [opt(STR, '크기', '비워 두면 미니', { choices: SIZES.map((name) => ({ name, value: name })) })]),
  cmd('문의', '운영자에게만 보이는 문의를 보내요', [opt(INT, '종류', '무엇에 대한 문의인가요?', { ...need, choices: KINDS.map((name, value) => ({ name, value })) })]),
  cmd('설정', '기록 공개와 알림을 설정해요'),
  cmd('운영', '운영자 전용 명령어예요', [
    sub('현황', '사이트와 봇의 현황을 봐요'),
    sub('유저', '유저 한 명의 기록을 자세히 봐요', [who]),
    sub('내역', '유저의 광자가 언제 왜 늘고 줄었는지 봐요', [who]),
    sub('서버점검', '채널과 역할의 권한을 점검하고 맞춰요'),
    sub('점검', '데이터가 이상한 계정을 찾아요'),
    sub('광자', '유저에게 광자를 지급하거나 회수해요', [who, opt(INT, '수량', '회수할 때는 앞에 -를 붙여요', { ...need, min_value: -1000000, max_value: 1000000 }), why]),
    sub('선물', '모든 유저에게 광자를 지급해요', [opt(INT, '수량', '한 명당 지급할 광자', { ...need, min_value: 1, max_value: 100000 }), why]),
    sub('제한', '유저의 이용을 제한해요', [who, why]),
    sub('제한해제', '유저의 이용 제한을 풀어요', [who, why]),
    sub('규칙', '서버 규칙을 미리 보고 올려요'),
    sub('공지', '공지를 올려요', [opt(BOOL, '사이트', '사이트에도 올릴까요? (기본: 예)'), opt(INT, '기간', '사이트에 며칠 동안 올릴까요? (기본: 7일)', { min_value: 1, max_value: 365 }), opt(BOOL, '알림', '공지 알림을 켠 유저에게 알림을 보낼까요? (기본: 아니요)')]),
    sub('공지내리기', '사이트에 올린 공지를 내려요'),
    sub('기록', '운영자가 한 일을 봐요'),
  ], { default_member_permissions: String(perm('moderate')) }),
  cmd('설치', '서버에 채널과 역할을 만들어요 (봇 주인 전용)', [opt(BOOL, '옮기기', '다른 서버에서 쓰던 봇을 이 서버로 옮겨요'), opt(BOOL, '바로가기', '사이트에 이 서버로 들어오는 버튼을 표시할까요? (기본: 예)')], { default_member_permissions: String(perm('admin')) }),
];
