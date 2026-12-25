// 화면과 테스트를 위한 가상 시간표다. 실제 KTX 운행 정보가 아니다.
// 실제 시간표는 재배포 조건을 확인하지 못해 공개 저장소에 넣지 않았다.
const timetable = (() => {
  // 노선별 첫차·막차(시), 출발 분, 역별 소요 시간(분)
  const lines = [
    {no:9001,kind:'KTX',first:6,last:22,minute:0,stops:{서울:0,광명:15,천안아산:35,대전:60,김천구미:85,동대구:110,울산:135,부산:160}},
    {no:9101,kind:'KTX',first:5,last:21,minute:20,stops:{부산:0,울산:25,동대구:50,김천구미:75,대전:100,천안아산:125,광명:145,서울:160}},
    {no:9201,kind:'KTX-산천',first:6,last:21,minute:10,stops:{서울:0,광명:15,대전:60,동대구:105,경주:125,포항:150}},
    {no:9301,kind:'KTX-산천',first:6,last:21,minute:31,stops:{포항:0,경주:25,동대구:45,대전:90,광명:135,서울:150}},
    {no:9401,kind:'KTX',first:6,last:21,minute:40,stops:{수서:0,동탄:15,평택지제:25,오송:50,대전:65,서대구:110,동대구:115,부산:165}},
    {no:9501,kind:'KTX',first:6,last:21,minute:45,stops:{부산:0,동대구:50,서대구:55,대전:100,오송:115,평택지제:140,동탄:150,수서:165}},
    {no:9601,kind:'KTX-산천',first:6,last:21,minute:5,stops:{용산:0,광명:12,천안아산:35,오송:48,익산:80,광주송정:110,목포:145}},
    {no:9701,kind:'KTX-산천',first:6,last:21,minute:15,stops:{목포:0,광주송정:35,익산:65,오송:97,천안아산:110,광명:133,용산:145}},
    {no:9801,kind:'KTX-이음',first:7,last:21,minute:25,stops:{서울:0,청량리:20,강릉:115}},
    {no:9901,kind:'KTX-이음',first:7,last:21,minute:35,stops:{강릉:0,청량리:95,서울:115}}
  ];
  return lines.flatMap(({no,kind,first,last,minute,stops}) =>
    Array.from({length:last-first+1},(_,i) => ({
      no:no+i, kind, days:i % 5 === 4 ? '금토일' : '매일',
      stops:Object.fromEntries(Object.entries(stops).map(([name,after]) => [name,(first+i)*60+minute+after]))
    })));
})();
