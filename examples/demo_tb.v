module tb;
    reg a=0,b=1,s=0,clk=0;
    wire result;
    logic_select_demo dut(a,b,s,clk,result);
    initial begin
        #5 clk=1; #1 if(result!==0) $fatal(1,"A sample");
        clk=0; s=1;
        #4 if(result!==0) $fatal(1,"hold");
        #1 clk=1; #1 if(result!==1) $fatal(1,"B sample");
        $display("DEMO_TB PASS"); $finish;
    end
endmodule
