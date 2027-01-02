// 디스코드 서버에 획득 소식을 올리는 등급. 이 등급과 그 위의 모든 등급입니다. 사이트, 봇, 데이터베이스가 함께 씁니다.
import { GRADES } from './grades.js';
export const RARE = GRADES.findIndex((g) => g.id === 'singular');
