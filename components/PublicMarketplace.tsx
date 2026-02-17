
import React, { useState, useMemo } from 'react';
import { ShoppingBag, Award, DollarSign, MessageCircle, ShieldCheck, CheckCircle2, Clock, Plus, Target, Info, User, ChevronRight } from 'lucide-react';
import { BountyQuestion, BountyAnswer, DocumentData } from '../types';

interface Props {
  bounties: BountyQuestion[];
  setBounties: React.Dispatch<React.SetStateAction<BountyQuestion[]>>;
  documents: DocumentData[];
  isDarkMode: boolean;
}

const PublicMarketplace: React.FC<Props> = ({ bounties, setBounties, documents, isDarkMode }) => {
  const [showAddBounty, setShowAddBounty] = useState(false);
  const [newBounty, setNewBounty] = useState({ title: '', description: '', reward: 100, importance: 'Medium' as BountyQuestion['importance'] });
  const [selectedBountyId, setSelectedBountyId] = useState<string | null>(null);

  const stats = useMemo(() => ({
    totalPrizes: bounties.reduce((acc, b) => acc + b.rewardValue, 0),
    activeBounties: bounties.filter(b => b.status === 'Open').length,
    resolvedValue: bounties.filter(b => b.status === 'Resolved').reduce((acc, b) => acc + b.rewardValue, 0)
  }), [bounties]);

  const addBounty = () => {
    if (!newBounty.title) return;
    const bounty: BountyQuestion = {
      id: `bounty-${Date.now()}`,
      title: newBounty.title,
      description: newBounty.description,
      rewardValue: newBounty.reward,
      importance: newBounty.importance,
      status: 'Open',
      answers: [],
      createdAt: new Date().toLocaleDateString()
    };
    setBounties(prev => [bounty, ...prev]);
    setShowAddBounty(false);
    setNewBounty({ title: '', description: '', reward: 100, importance: 'Medium' });
  };

  const verifyAnswer = (bountyId: string, answerId: string) => {
    setBounties(prev => prev.map(b => {
      if (b.id === bountyId) {
        return {
          ...b,
          status: 'Resolved',
          answers: b.answers.map(a => a.id === answerId ? { ...a, isVerified: true } : a)
        };
      }
      return b;
    }));
  };

  return (
    <div className={`h-full overflow-y-auto p-4 md:p-10 transition-colors ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="max-w-7xl mx-auto space-y-12 pb-20">
        
        <header className="flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
           <div className="flex items-center gap-5">
              <div className="p-5 bg-indigo-600 rounded-[2.5rem] text-white shadow-2xl"><ShoppingBag size={32} /></div>
              <div>
                 <h2 className="text-4xl font-black tracking-tighter">Forensic Marketplace</h2>
                 <p className="text-[10px] font-black uppercase text-slate-500 tracking-[0.4em] mt-1">Intelligence Monetization Hub</p>
              </div>
           </div>
           
           <div className="flex gap-4">
              <div className={`px-6 py-3 rounded-2xl border flex flex-col ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
                 <span className="text-[7px] font-black uppercase text-indigo-500 tracking-widest">Total Prizes</span>
                 <span className="text-xl font-black text-indigo-500">${stats.totalPrizes.toLocaleString()}</span>
              </div>
              <button onClick={() => setShowAddBounty(true)} className="px-8 py-3 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase shadow-xl shadow-indigo-900/40 flex items-center gap-2">
                 <Plus size={16} /> Place Bounty
              </button>
           </div>
        </header>

        {showAddBounty && (
          <div className={`p-10 rounded-[3rem] border animate-in slide-in-from-top-4 duration-300 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'}`}>
             <h3 className="text-lg font-black tracking-tight mb-8">New Forensic Inquiry</h3>
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                <div className="space-y-4">
                   <label className="text-[9px] font-black uppercase text-slate-500">Bounty Subject</label>
                   <input value={newBounty.title} onChange={e => setNewBounty({...newBounty, title: e.target.value})} className={`w-full p-4 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-inner'}`} placeholder="What specific information is needed?" />
                   <label className="text-[9px] font-black uppercase text-slate-500">Intel Description</label>
                   <textarea value={newBounty.description} onChange={e => setNewBounty({...newBounty, description: e.target.value})} className={`w-full h-32 p-4 rounded-xl text-xs outline-none resize-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-inner'}`} placeholder="Context for the bounty hunters..." />
                </div>
                <div className="space-y-4">
                   <label className="text-[9px] font-black uppercase text-slate-500">Reward Value ($)</label>
                   <input type="number" value={newBounty.reward} onChange={e => setNewBounty({...newBounty, reward: parseInt(e.target.value)})} className={`w-full p-4 rounded-xl text-xs outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-100 shadow-inner'}`} />
                   <label className="text-[9px] font-black uppercase text-slate-500">Importance Rank</label>
                   <div className="flex gap-2">
                      {['Low', 'Medium', 'High', 'Critical'].map(r => (
                        <button key={r} onClick={() => setNewBounty({...newBounty, importance: r as any})} className={`flex-1 py-3 rounded-xl text-[9px] font-black uppercase border transition-all ${newBounty.importance === r ? 'bg-indigo-600 border-indigo-500 text-white' : 'text-slate-400 border-slate-200 dark:border-slate-800'}`}>
                           {r}
                        </button>
                      ))}
                   </div>
                </div>
             </div>
             <div className="flex gap-4">
                <button onClick={addBounty} className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase">Broadcast Bounty</button>
                <button onClick={() => setShowAddBounty(false)} className={`flex-1 py-4 rounded-2xl font-black text-xs uppercase ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>Cancel</button>
             </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
           {/* Bounty List */}
           <div className="lg:col-span-2 space-y-6">
              <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-500 flex items-center gap-3">
                 <Target className="text-rose-500" /> Open Forensic Inquiries
              </h3>
              {bounties.length === 0 && <div className="p-20 text-center opacity-20"><Award size={48} className="mx-auto mb-4" /><p className="font-black text-xs uppercase tracking-widest">Marketplace Registry Empty</p></div>}
              {bounties.map(b => (
                <div 
                  key={b.id} 
                  onClick={() => setSelectedBountyId(b.id)}
                  className={`p-8 rounded-[3rem] border transition-all cursor-pointer group relative overflow-hidden ${
                    selectedBountyId === b.id ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 
                    isDarkMode ? 'bg-slate-900 border-slate-800 hover:border-indigo-500' : 'bg-white border-slate-200 shadow-sm hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-4">
                     <div className="flex items-center gap-3">
                        <span className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest ${
                          b.importance === 'Critical' ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20' : 
                          b.importance === 'High' ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' : 
                          'bg-indigo-500/10 text-indigo-500 border border-indigo-500/20'
                        }`}>
                           {b.importance} Rank
                        </span>
                        <span className="text-[9px] font-black text-slate-400 uppercase">{b.createdAt}</span>
                     </div>
                     <div className="flex items-center gap-2 text-indigo-500">
                        <DollarSign size={16} />
                        <span className="text-xl font-black">{b.rewardValue.toLocaleString()}</span>
                     </div>
                  </div>
                  <h4 className="text-xl font-black tracking-tight mb-2 group-hover:text-indigo-500 transition-colors">{b.title}</h4>
                  <p className="text-sm text-slate-500 line-clamp-2 leading-relaxed">{b.description}</p>
                  
                  <div className="mt-6 pt-6 border-t flex items-center justify-between">
                     <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2 text-[9px] font-black uppercase text-slate-400">
                           <MessageCircle size={12} /> {b.answers.length} Answers
                        </div>
                        <div className="flex items-center gap-2 text-[9px] font-black uppercase text-slate-400">
                           <ShieldCheck size={12} /> {b.status}
                        </div>
                     </div>
                     <ChevronRight size={16} className="text-slate-300 group-hover:text-indigo-500 transition-colors" />
                  </div>
                </div>
              ))}
           </div>

           {/* Bounty Details / Answers */}
           <aside className={`lg:col-span-1 border rounded-[3rem] p-8 flex flex-col h-fit sticky top-10 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'}`}>
              {selectedBountyId ? (
                <>
                  <div className="flex items-center justify-between mb-8">
                     <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Bounty Intel Details</h3>
                     <span className="p-2 bg-indigo-500/10 text-indigo-500 rounded-xl"><Info size={16} /></span>
                  </div>
                  
                  {bounties.find(b => b.id === selectedBountyId)?.answers.length === 0 ? (
                    <div className="py-20 text-center opacity-30 space-y-4">
                       <Clock size={32} className="mx-auto" />
                       <p className="text-[10px] font-black uppercase tracking-widest leading-relaxed">Awaiting public signal submission...</p>
                    </div>
                  ) : (
                    <div className="space-y-6">
                       {bounties.find(b => b.id === selectedBountyId)?.answers.map(a => (
                         <div key={a.id} className={`p-6 rounded-2xl border ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-inner'}`}>
                            <div className="flex items-center justify-between mb-3">
                               <div className="flex items-center gap-2">
                                  <div className="w-6 h-6 rounded-full bg-indigo-500/10 flex items-center justify-center text-indigo-500"><User size={12} /></div>
                                  <span className="text-[10px] font-black truncate">{a.author}</span>
                               </div>
                               {a.isVerified && <CheckCircle2 size={14} className="text-emerald-500" />}
                            </div>
                            <p className="text-xs font-medium leading-relaxed mb-4 text-slate-600 dark:text-slate-400">"{a.text}"</p>
                            {!a.isVerified && bounties.find(b => b.id === selectedBountyId)?.status !== 'Resolved' && (
                              <button 
                                onClick={() => verifyAnswer(selectedBountyId, a.id)}
                                className="w-full py-2 bg-emerald-600 text-white rounded-xl text-[8px] font-black uppercase shadow-lg shadow-emerald-900/20"
                              >
                                Verify & Pay Bounty
                              </button>
                            )}
                         </div>
                       ))}
                    </div>
                  )}
                  
                  <div className="mt-auto pt-8 border-t flex flex-col items-center">
                     <p className="text-[8px] font-black uppercase text-slate-500 tracking-[0.3em] mb-4">Master Admin Auth Only</p>
                     <div className="p-4 bg-indigo-600/5 rounded-2xl border border-indigo-500/10 w-full text-center">
                        <p className="text-[9px] font-medium leading-relaxed text-indigo-500">Verification triggers internal vault atomic payout and document locking.</p>
                     </div>
                  </div>
                </>
              ) : (
                <div className="py-40 text-center opacity-20">
                   <Target size={48} className="mx-auto mb-4" />
                   <p className="text-[10px] font-black uppercase tracking-[0.2em]">Select investigation bounty to view intelligence submissions</p>
                </div>
              )}
           </aside>
        </div>
      </div>
    </div>
  );
};

export default PublicMarketplace;
