import type { PublicActor } from './roles';
export type Sheet = {
  uid: string;
  owner: string;
  stamp: number;
  editable: boolean;
  changedAt: number;
  by: string;
  data: PublicActor;
};
export type Player = {
  id: string;
  kp: boolean;
  name: string;
  online: boolean;
};
export type Roll = {
  id: number;
  at: number;
  who: string;
  kp: boolean;
  values: number[];
  sides: number;
  mod: number;
  total: number;
  what: string;
};
export type Msg = {
  id: number;
  at: number;
  by: string;
  who: string;
  kp: boolean;
  text: string;
};
export type View = {
  stage:{fight?:import('./table').Fight,ink?:import('./table').Ink[],epoch?:number,time:number,map:number,music:number,start:number,pos:number,playing:boolean,pieces?:Record<string,number[]>}; journalRev:number;
  chatRev?: number;
  threads?: Record<string, Msg[]>;
  hiddenSeq?: number;
  hiddenRolls?: Roll[];
  cards?: Sheet[];
  cardRev?: number;
  code: string;
  expires: number;
  version: number;
  seq: number;
  me: string;
  label: string;
  locked: boolean;
  people: Player[];
  rolls?: Roll[];
  token?: string;
  closed?: boolean;
};
