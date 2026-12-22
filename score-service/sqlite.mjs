// Dedicated store. No database is opened on import. Local replay history and
// profile/user-storage files do not live here and cannot enter the read path.
import {SCORE_PUBLIC_AUDIENCE} from '../web/score-submission.mjs';
export function createScoreStore(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS ne_verified_play_v1(
    id INTEGER PRIMARY KEY,actor_id INTEGER NOT NULL CHECK(actor_id>0),
    chart_id TEXT NOT NULL,chart_digest TEXT NOT NULL,judge_version TEXT NOT NULL,
    replay_digest TEXT NOT NULL,score INTEGER NOT NULL,rank TEXT NOT NULL,
    just_percent REAL NOT NULL,judgments TEXT NOT NULL,replay_json TEXT NOT NULL,
    audience TEXT NOT NULL DEFAULT 'private',
    UNIQUE(actor_id,chart_id,chart_digest,judge_version,replay_digest)
  ) STRICT`);
  // A database from the earlier private-only prototype is never bulk published.
  if(!database.prepare('PRAGMA table_info(ne_verified_play_v1)').all().some(col=>col.name==='audience'))
    database.exec("ALTER TABLE ne_verified_play_v1 ADD COLUMN audience TEXT NOT NULL DEFAULT 'private'");
  database.exec(`CREATE INDEX IF NOT EXISTS ne_verified_board_v1 ON ne_verified_play_v1
    (chart_id,chart_digest,judge_version,audience,score DESC,just_percent DESC,id)`);
  const save=database.prepare(`INSERT INTO ne_verified_play_v1(
    actor_id,chart_id,chart_digest,judge_version,replay_digest,score,rank,just_percent,judgments,replay_json,audience
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(actor_id,chart_id,chart_digest,judge_version,replay_digest)
    DO UPDATE SET audience=excluded.audience WHERE ne_verified_play_v1.audience<>excluded.audience RETURNING id`);
  const get=database.prepare(`SELECT id FROM ne_verified_play_v1 WHERE actor_id=? AND chart_id=?
    AND chart_digest=? AND judge_version=? AND replay_digest=?`);
  const predicate='chart_id=? AND chart_digest=? AND judge_version=? AND audience=?';
  const list=database.prepare('SELECT id,score,rank,just_percent,judgments FROM ne_verified_play_v1 WHERE '+predicate+
    ' ORDER BY score DESC,just_percent DESC,id ASC LIMIT ? OFFSET ?');
  const replay=database.prepare('SELECT replay_json FROM ne_verified_play_v1 WHERE '+predicate+' AND id=?');
  const boardKey=b=>[b.chartId,b.digest,b.judgeVersion,SCORE_PUBLIC_AUDIENCE];
  return {
    putOnce({actorId,chartId,chartDigest,judgeVersion,replayDigest,summary,replayJson,audience}){
      if(audience!==SCORE_PUBLIC_AUDIENCE)throw new Error('explicit submission required');
      const key=[actorId,chartId,chartDigest,judgeVersion,replayDigest];
      const row=save.get(...key,summary.score,summary.rank,summary.justPercent,JSON.stringify(summary.counts),replayJson,audience);
      return {id:(row??get.get(...key)).id,created:!!row};
    },
    entries(board,limit,offset){
      return list.all(...boardKey(board),limit,offset).map((r,i)=>({submissionId:r.id,rankedChartId:board.chartId,
        position:offset+i+1,score:r.score,rank:r.rank,justPercent:r.just_percent,counts:JSON.parse(r.judgments)}));
    },
    replay(board,id){const r=replay.get(...boardKey(board),id);return r?JSON.parse(r.replay_json):null;}
  };
}
