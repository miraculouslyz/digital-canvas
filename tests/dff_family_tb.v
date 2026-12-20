`timescale 1ns/1ps
module tb;
  reg d=0, clk=0, en=1, rst_n=1, rst=0, set_n=1, si=0, se=0;
  wire qr, qn, qe, qs, qp, qh, qrs, qscan, q;
  DCV_DFF     u_dff (.D(d), .CLK(clk), .Q(q));
  DCV_DFFR    u_async_n (.D(d), .CLK(clk), .RST_N(rst_n), .Q(qr));
  DCV_DFFN    u_fall (.D(d), .CLK(clk), .Q(qn));
  DCV_DFFE    u_en (.D(d), .CLK(clk), .EN(en), .Q(qe));
  DCV_DFFSYNC u_sync (.D(d), .CLK(clk), .RST_N(rst_n), .Q(qs));
  DCV_DFFSET  u_set (.D(d), .CLK(clk), .SET_N(set_n), .Q(qp));
  DCV_DFFRH   u_async_h (.D(d), .CLK(clk), .RST(rst), .Q(qh));
  DCV_DFFRS   u_dual (.D(d), .CLK(clk), .RST_N(rst_n), .SET_N(set_n), .Q(qrs));
  DCV_DFFSCAN u_scan (.D(d), .CLK(clk), .SI(si), .SE(se), .Q(qscan));

  task rise;
    begin #2 clk=1; #1; end
  endtask
  task fall;
    begin #2 clk=0; #1; end
  endtask
  task verify;
    input [8:0] want;
    input [8*55-1:0] label;
    begin
      if ({q,qr,qn,qe,qs,qp,qh,qrs,qscan} !== want)
        $fatal(1,"%0s: actual=%b expected=%b",label,{q,qr,qn,qe,qs,qp,qh,qrs,qscan},want);
    end
  endtask
  initial begin
    #1; d=1; rise();
    verify(9'b11x111111,"rising models capture, falling model does not");
    d=0; fall();
    verify(9'b110111111,"positive-edge models hold on falling edge");
    en=0; si=1; se=1; rise();
    verify(9'b000100001,"enable holds, scan uses SI, falling model holds");
    d=1; si=0; fall();
    verify(9'b001100001,"falling model captures D, scan ignores fall");
    rise();
    verify(9'b111111110,"scan captures SI, positive models capture D");
    fall();
    rst_n=0; rst=1; #1;
    verify(9'b101111000,"async resets clear without edge, sync holds");
    rise();
    verify(9'b101101000,"synchronous reset clears on rising edge");
    d=0; en=0; se=0; fall();
    set_n=0; #1;
    verify(9'b100101000,"preset active, reset wins when both asserted");
    rst_n=1; #1;
    verify(9'b100101010,"remaining preset applies when reset releases");
    set_n=1; rst=0; #1;
    verify(9'b100101010,"releasing active controls without clock holds");
    rise();
    verify(9'b000100000,"rising edge takes D again, disabled enable holds");
    fall();
    rst_n=0;set_n=0; #1;
    verify(9'b000101000,"simultaneous assertion is reset-dominant");
    rst_n=1;set_n=1; #1;
    verify(9'b000101000,"simultaneous release keeps last state");
    $display("DFF family PASS");
    $finish;
  end
endmodule
